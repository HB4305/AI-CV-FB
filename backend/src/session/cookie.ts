import type { CookieOptions, Request, Response } from "express";
import { ADMIN_SESSION_SECONDS } from "../admin/adminStore.js";

const NAME = "sid";
const ADMIN_NAME = "admin_sid";

function readCookie(req: Request, name: string): string | undefined {
  const cookies = req.headers.cookie?.split(";") ?? [];
  const cookie = cookies.map((part) => part.trim()).find((part) => part.startsWith(name + "="));
  return cookie?.slice(name.length + 1);
}

export function readSessionId(req: Request): string | undefined {
  return readCookie(req, NAME);
}

export function setSessionCookie(res: Response, id: string, secure: boolean): void {
  res.cookie(NAME, id, cookieOptions(secure));
}

export function clearSessionCookie(res: Response, secure: boolean): void {
  res.clearCookie(NAME, cookieOptions(secure));
}

export function readAdminToken(req: Request): string | undefined {
  return readCookie(req, ADMIN_NAME);
}

export function setAdminCookie(res: Response, token: string, secure: boolean): void {
  const maxAge = ADMIN_SESSION_SECONDS * 1_000;
  res.cookie(ADMIN_NAME, token, { ...adminCookieOptions(secure), maxAge });
}

export function clearAdminCookie(res: Response, secure: boolean): void {
  res.clearCookie(ADMIN_NAME, adminCookieOptions(secure));
}

function cookieOptions(secure: boolean): CookieOptions {
  return {
    httpOnly: true, // JavaScript in the page cannot read it, so injected scripts cannot steal it
    sameSite: "strict", // the browser does not send it with requests started by other sites
    secure, // sent over HTTPS only
  };
}

// Sent to the admin API only.
function adminCookieOptions(secure: boolean): CookieOptions {
  return { ...cookieOptions(secure), path: "/api/admin" };
}
