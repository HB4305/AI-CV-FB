import type { CookieOptions, Request, Response } from "express";

const NAME = "sid";

export function readSessionId(req: Request): string | undefined {
  const cookies = req.headers.cookie?.split(";") ?? [];
  const cookie = cookies.map((part) => part.trim()).find((part) => part.startsWith(NAME + "="));
  return cookie?.slice(NAME.length + 1);
}

export function setSessionCookie(res: Response, id: string, secure: boolean): void {
  res.cookie(NAME, id, cookieOptions(secure));
}

export function clearSessionCookie(res: Response, secure: boolean): void {
  res.clearCookie(NAME, cookieOptions(secure));
}

function cookieOptions(secure: boolean): CookieOptions {
  return {
    httpOnly: true, // JavaScript in the page cannot read it, so injected scripts cannot steal it
    sameSite: "strict", // the browser does not send it with requests started by other sites
    secure, // sent over HTTPS only
  };
}
