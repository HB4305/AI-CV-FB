import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Response } from "supertest";
import { createDb } from "../../src/db.js";
import { PostgresStore } from "../../src/session/postgresStore.js";
import { makePdf } from "../helpers/makePdf.js";
import { VALID_REVIEW } from "../helpers/review.js";
import { LONG_CV, sessionIdOf, testApp, upload } from "../helpers/testApp.js";

const FOUR_MB = 4 * 1024 * 1024;

let pdf: Uint8Array;
beforeAll(async () => {
  pdf = await makePdf({ text: LONG_CV });
});

// The app logs every error. Catch the logs, so tests can check them and the output stays clean.
let errorLog: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  errorLog.mockRestore();
});

function cookieOf(res: Response): string {
  return res.get("Set-Cookie")?.[0] ?? "";
}

describe("POST /api/cv", () => {
  it("saves the CV and returns only the file name", async () => {
    const { agent, store } = testApp();
    const res = await upload(agent, pdf);

    expect(res.status).toBe(201);
    expect(res.body).toEqual({ fileName: "cv.pdf", truncated: false, looksLikeCv: true });
    expect((await store.get(sessionIdOf(res)))?.cvText).toContain("Software Engineer");
  });

  it("protects the session cookie", async () => {
    const res = await upload(testApp().agent, pdf);
    expect(cookieOf(res)).toContain("HttpOnly");
    expect(cookieOf(res)).toContain("SameSite=Strict");
    expect(cookieOf(res)).not.toContain("Secure");
  });

  it("sends the cookie only over HTTPS in production", async () => {
    const res = await upload(testApp({ cookieSecure: true }).agent, pdf);
    expect(cookieOf(res)).toContain("Secure");
  });

  it("keeps Vietnamese letters in the file name", async () => {
    const res = await upload(testApp().agent, pdf, "CV Nguyễn Văn Ví Dụ.pdf");
    expect(res.body.fileName).toBe("CV Nguyễn Văn Ví Dụ.pdf");
  });

  it("deletes the previous session when another CV is uploaded", async () => {
    const { agent, store } = testApp();
    const first = sessionIdOf(await upload(agent, pdf));
    const second = sessionIdOf(await upload(agent, pdf));

    expect(await store.get(first)).toBeNull();
    expect(await store.get(second)).not.toBeNull();
  });

  it("keeps the previous session when the new file cannot be read", async () => {
    const { agent, store } = testApp();
    const id = sessionIdOf(await upload(agent, pdf));
    const res = await upload(agent, new TextEncoder().encode("not a PDF"));

    expect(res.status).toBe(415);
    expect(await store.get(id)).not.toBeNull();
  });

  it("rejects a file over 4 MB", async () => {
    const res = await upload(testApp().agent, new Uint8Array(FOUR_MB + 1));
    expect(res.status).toBe(413);
    expect(res.body).toMatchObject({ code: "FILE_TOO_LARGE", retryable: false });
  });

  it("reads a file of exactly 4 MB", async () => {
    // The size is accepted, so the next check runs: these bytes are not a PDF.
    const res = await upload(testApp().agent, new Uint8Array(FOUR_MB));
    expect(res.body.code).toBe("NOT_PDF");
  });

  it("asks for a file when there is none", async () => {
    const res = await testApp().agent.post("/api/cv");
    expect(res.status).toBe(400);
    expect(res.body.code).toBe("NO_FILE");
  });

  it("rejects a form that is not a single CV file", async () => {
    const wrongField = await testApp().agent.post("/api/cv").attach("photo", Buffer.from("x"), "x");
    const brokenForm = await testApp()
      .agent.post("/api/cv")
      .set("Content-Type", "multipart/form-data; boundary=x")
      .send("--x\r\nbroken");

    for (const res of [wrongField, brokenForm]) {
      expect(res.status).toBe(400);
      expect(res.body.code).toBe("INVALID_REQUEST");
    }
  });

  it("allows 60 uploads per IP address in an hour", async () => {
    const { agent } = testApp();
    const send = (ip: string) => agent.post("/api/cv").set("X-Forwarded-For", ip);
    for (let i = 0; i < 60; i++) expect((await send("1.1.1.1")).status).toBe(400);

    const refused = await send("1.1.1.1");
    expect(refused.status).toBe(429);
    expect(refused.body).toMatchObject({ code: "TOO_MANY_REQUESTS", retryAfterSeconds: 3_600 });
    expect((await send("2.2.2.2")).status).toBe(400);
  });

  it("hides internal details and the CV when storage fails", async () => {
    const store = new PostgresStore(
      createDb(async () => {
        throw new Error(`db.internal refused: ${LONG_CV}`);
      }),
    );
    const res = await upload(testApp({ store }).agent, pdf);

    expect(res.status).toBe(503);
    expect(res.body).toEqual({
      code: "STORAGE_UNAVAILABLE",
      message: "We couldn't reach our storage. Please try again.",
      retryable: true,
    });
    // The log says what failed and where, and nothing else.
    expect(errorLog).toHaveBeenCalledExactlyOnceWith({
      code: "STORAGE_UNAVAILABLE",
      method: "POST",
      path: "/api/cv",
      ms: expect.any(Number),
    });
  });
});

// A store that cannot be reached, as when the database is down.
function brokenStore(): PostgresStore {
  return new PostgresStore(
    createDb(async () => {
      throw new Error("connection refused");
    }),
  );
}

describe("GET /api/session", () => {
  it("returns the review and the chat, but never the CV", async () => {
    const { agent, store } = testApp();
    const id = sessionIdOf(await upload(agent, pdf));
    const review = VALID_REVIEW;
    const turns = [{ id: "t1", question: "Is it good?", answer: "Yes.", stopped: false }];
    const reviews = { en: review };
    await store.update(id, (session) => ({ ...session, reviews, turns }));

    const res = await agent.get("/api/session");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ reviews, turns });
    expect(res.text).not.toContain("Software Engineer");
  });

  it("returns an empty session right after the upload", async () => {
    const { agent } = testApp();
    await upload(agent, pdf);
    expect((await agent.get("/api/session")).body).toEqual({ reviews: {}, turns: [] });
  });

  it("tells the browser not to keep a copy", async () => {
    const { agent } = testApp();
    await upload(agent, pdf);
    expect((await agent.get("/api/session")).get("Cache-Control")).toBe("no-store");
  });

  it("returns 204 when there is no session", async () => {
    const noCookie = await testApp().agent.get("/api/session");
    const unknownId = await testApp().agent.get("/api/session").set("Cookie", "sid=unknown");
    expect(noCookie.status).toBe(204);
    expect(unknownId.status).toBe(204);
  });

  it("does not show one visitor's session to another", async () => {
    const { agent, store } = testApp();
    await upload(agent, pdf);
    expect((await testApp({ store }).agent.get("/api/session")).status).toBe(204);
  });

  it("reports a storage failure instead of an empty session", async () => {
    const { agent } = testApp({ store: brokenStore() });
    const res = await agent.get("/api/session").set("Cookie", "sid=some-id");
    expect(res.status).toBe(503);
    expect(res.body.code).toBe("STORAGE_UNAVAILABLE");
  });
});

describe("DELETE /api/session", () => {
  it("deletes the CV and the cookie", async () => {
    const { agent, store } = testApp();
    const id = sessionIdOf(await upload(agent, pdf));

    const res = await agent.delete("/api/session");
    expect(res.status).toBe(204);
    expect(cookieOf(res)).toContain("sid=;");
    expect(cookieOf(res)).toContain("Expires=Thu, 01 Jan 1970");
    expect(await store.get(id)).toBeNull();
    expect((await agent.get("/api/session")).status).toBe(204);
  });

  it("succeeds when there is nothing left to delete", async () => {
    const { agent } = testApp();
    await upload(agent, pdf);
    for (let i = 0; i < 2; i++) expect((await agent.delete("/api/session")).status).toBe(204);
  });

  it("keeps the cookie when storage fails, so the user can try again", async () => {
    const { agent } = testApp({ store: brokenStore() });
    const res = await agent.delete("/api/session").set("Cookie", "sid=some-id");
    expect(res.status).toBe(503);
    expect(cookieOf(res)).toBe("");
  });
});
