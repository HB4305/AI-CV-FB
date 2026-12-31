// The admin API, under /api/admin.
import { Router, type Request } from "express";
import { z } from "zod";
import type { AdminAccount } from "../admin/adminStore.js";
import { changePassword, currentAdmin, login, normalizeUsername } from "../admin/auth.js";
import { SYSTEM_PROMPT } from "../ai/prompts.js";
import type { AppDeps } from "../app.js";
import { AppError } from "../errors.js";
import { clearAdminCookie, readAdminToken, setAdminCookie } from "../session/cookie.js";
import { readBody } from "./readBody.js";

// The longest text that is worth hashing.
const secret = z.string().min(1).max(200);
const Login = z.object({ username: z.string().min(1).max(100), password: secret });
const Passwords = z.object({ current: secret, next: z.string().min(12).max(200) });
// The database takes no null character.
const Prompt = z.object({
  prompt: z
    .string()
    .transform((text) => text.replaceAll("\u0000", ""))
    .pipe(z.string().trim().min(1).max(8_000)),
});

const PageNumber = z.string().regex(/^\d{1,5}$/).transform(Number);

// Only an id in the right shape reaches the store.
function conversationId(req: Request): string {
  const id = req.params.id;
  if (typeof id !== "string" || !/^[0-9a-f]{32}$/.test(id)) throw new AppError("NOT_FOUND");
  return id;
}

export function adminRoutes(deps: AppDeps): Router {
  const { admins, limiter, prompts, history, stats, cookieSecure } = deps;
  const router = Router();

  router.use((_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });

  // Every try to guess a password counts, the right one too.
  async function limitGuesses(req: Request): Promise<void> {
    const { allowed, retryAfterSeconds } = await limiter.hit("login", req.ip ?? "unknown");
    if (!allowed) throw new AppError("TOO_MANY_REQUESTS", { retryAfterSeconds });
  }

  async function requireAdmin(req: Request): Promise<AdminAccount> {
    const admin = await currentAdmin(admins, readAdminToken(req));
    if (!admin) throw new AppError("ADMIN_LOGIN_REQUIRED");
    return admin;
  }

  router.post("/login", readBody, async (req, res) => {
    const body = Login.safeParse(req.body);
    if (!body.success) throw new AppError("INVALID_REQUEST");
    await limitGuesses(req);

    const token = await login(admins, body.data.username, body.data.password);
    if (!token) throw new AppError("ADMIN_LOGIN_FAILED");
    setAdminCookie(res, token, cookieSecure);
    res.json({ username: normalizeUsername(body.data.username) });
  });

  router.post("/logout", async (req, res) => {
    const token = readAdminToken(req);
    if (token) await admins.deleteSession(token);
    clearAdminCookie(res, cookieSecure);
    res.status(204).end();
  });

  router.get("/me", async (req, res) => {
    const { username } = await requireAdmin(req);
    res.json({ username });
  });

  router.put("/password", readBody, async (req, res) => {
    const admin = await requireAdmin(req);
    const body = Passwords.safeParse(req.body);
    if (!body.success) throw new AppError("INVALID_REQUEST");
    await limitGuesses(req);

    const token = await changePassword(admins, admin, body.data.current, body.data.next);
    if (!token) throw new AppError("ADMIN_LOGIN_FAILED");
    setAdminCookie(res, token, cookieSecure);
    res.status(204).end();
  });

  router.get("/prompt", async (req, res) => {
    await requireAdmin(req);
    const [saved, versions] = await Promise.all([prompts.current(), prompts.versions()]);
    res.json({
      prompt: saved ?? SYSTEM_PROMPT,
      isDefault: saved === null,
      defaultPrompt: SYSTEM_PROMPT,
      versions,
    });
  });

  router.put("/prompt", readBody, async (req, res) => {
    const { username } = await requireAdmin(req);
    const body = Prompt.safeParse(req.body);
    if (!body.success) throw new AppError("INVALID_REQUEST");
    await prompts.save(body.data.prompt, username);
    res.status(204).end();
  });

  // Back to the prompt in the code.
  router.delete("/prompt", async (req, res) => {
    const { username } = await requireAdmin(req);
    await prompts.save(null, username);
    res.status(204).end();
  });

  router.get("/stats", async (req, res) => {
    await requireAdmin(req);
    res.json({ days: await stats.usage(14) });
  });

  router.get("/conversations", async (req, res) => {
    await requireAdmin(req);
    const page = PageNumber.safeParse(req.query.page ?? "0");
    if (!page.success) throw new AppError("INVALID_REQUEST");
    res.json(await history.list(page.data));
  });

  router.get("/conversations/:id", async (req, res) => {
    await requireAdmin(req);
    const conversation = await history.get(conversationId(req));
    if (!conversation) throw new AppError("NOT_FOUND");
    res.json(conversation);
  });

  router.delete("/conversations/:id", async (req, res) => {
    await requireAdmin(req);
    await history.delete(conversationId(req));
    res.status(204).end();
  });

  router.use(() => {
    throw new AppError("NOT_FOUND");
  });

  return router;
}
