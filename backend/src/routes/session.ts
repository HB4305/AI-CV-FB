import { Router } from "express";
import type { AppDeps } from "../app.js";
import { clearSessionCookie, readSessionId } from "../session/cookie.js";

export function sessionRoutes({ store, cookieSecure }: AppDeps): Router {
  const router = Router();

  // Lets the page show the review and the chat again after a reload.
  router.get("/session", async (req, res) => {
    // Without this, the browser could keep a copy after the user deletes the session.
    res.set("Cache-Control", "no-store");

    const id = readSessionId(req);
    const session = id ? await store.get(id) : null;
    if (!session) {
      res.status(204).end();
      return;
    }
    // Name the fields one by one, so the CV text is never sent by accident.
    const { reviews, turns, notCv, truncated } = session;
    const warn = notCv && Object.keys(reviews).length === 0;
    res.json({
      reviews,
      turns,
      ...(warn && { looksLikeCv: false }),
      ...(truncated && { truncated }),
    });
  });

  router.delete("/session", async (req, res) => {
    const id = readSessionId(req);
    // If this fails, the cookie stays and the user can try again.
    if (id) await store.delete(id);
    clearSessionCookie(res, cookieSecure);
    res.status(204).end();
  });

  return router;
}
