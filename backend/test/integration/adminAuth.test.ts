import type { Express } from "express";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryAdminStore } from "../../src/admin/adminStore.js";
import { createAdmin } from "../../src/admin/auth.js";
import { testApp, type TestAgent } from "../helpers/testApp.js";

let app: Express;
let agent: TestAgent;
let password: string;
beforeEach(async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const admins = new MemoryAdminStore();
  password = await createAdmin(admins, "alex");
  ({ app, agent } = testApp({ admins }));
});
afterEach(() => {
  vi.restoreAllMocks();
});

const logIn = (who: TestAgent, username = "alex", secret = password) =>
  who.post("/api/admin/login").send({ username, password: secret });

describe("admin login", () => {
  it("sets a cookie that only the admin API gets", async () => {
    const res = await logIn(agent, " Alex ");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ username: "alex" });
    expect(res.get("Cache-Control")).toBe("no-store");
    const cookie = res.get("Set-Cookie")![0]!;
    expect(cookie).toContain("admin_sid=");
    expect(cookie).toContain("Path=/api/admin;");
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Strict");
    expect(cookie).toContain("Max-Age=28800");
    expect((await agent.get("/api/admin/me")).body).toEqual({ username: "alex" });
  });

  it("is secure in production", async () => {
    const admins = new MemoryAdminStore();
    const secret = await createAdmin(admins, "alex");
    const res = await logIn(testApp({ admins, cookieSecure: true }).agent, "alex", secret);

    expect(res.get("Set-Cookie")![0]).toContain("Secure");
  });

  it("answers the same for a wrong name and a wrong password", async () => {
    const wrongName = await logIn(agent, "sam");
    const wrongPassword = await logIn(agent, "alex", "wrong password!");

    expect(wrongName.status).toBe(401);
    expect(wrongName.body).toEqual({
      code: "ADMIN_LOGIN_FAILED",
      message: "Wrong username or password.",
      retryable: false,
    });
    expect(wrongPassword.body).toEqual(wrongName.body);
    expect(wrongPassword.get("Set-Cookie")).toBeUndefined();
  });

  it("allows 10 tries in an hour from one address, the right password included", async () => {
    for (let i = 0; i < 10; i++) expect((await logIn(agent, "alex", "wrong")).status).toBe(401);
    const refused = await logIn(agent);

    expect(refused.status).toBe(429);
    expect(refused.body.code).toBe("TOO_MANY_REQUESTS");
    // Just under an hour: hashing ten passwords takes a few seconds.
    expect(refused.body.retryAfterSeconds).toBeGreaterThan(3_500);
    const elsewhere = request(app).post("/api/admin/login").set("X-Forwarded-For", "2.2.2.2");
    expect((await elsewhere.send({ username: "alex", password })).status).toBe(200);
  });

  it.each([
    ["nothing", undefined],
    ["no password", { username: "alex" }],
    ["a very long password", { username: "alex", password: "p".repeat(201) }],
  ])("refuses %s as a login", async (_case, body) => {
    const res = await agent.post("/api/admin/login").send(body);

    expect(res.status).toBe(400);
    expect(res.body.code).toBe("INVALID_REQUEST");
  });

  it("never puts the password in the logs", async () => {
    await logIn(agent, "alex", "my secret password");

    expect(console.error).toHaveBeenCalled();
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("my secret password");
  });
});

describe("the admin API without a session", () => {
  it.each([
    ["GET", "/api/admin/me"],
    ["PUT", "/api/admin/password"],
  ] as const)("refuses %s %s", async (method, path) => {
    const res = await agent[method === "GET" ? "get" : "put"](path).send({
      current: password,
      next: "a new long password",
    });

    expect(res.status).toBe(401);
    expect(res.body).toMatchObject({ code: "ADMIN_LOGIN_REQUIRED", message: "Please log in again." });
  });

  it("has nothing at other paths", async () => {
    const res = await agent.get("/api/admin/nothing");

    expect(res.status).toBe(404);
    expect(res.body.code).toBe("NOT_FOUND");
  });
});

describe("admin logout", () => {
  it("ends the session, even for someone who kept the cookie", async () => {
    const cookie = (await logIn(agent)).get("Set-Cookie")![0]!.split(";")[0]!;

    const res = await agent.post("/api/admin/logout");

    expect(res.status).toBe(204);
    expect(res.get("Set-Cookie")![0]).toContain("admin_sid=;");
    expect((await request(app).get("/api/admin/me").set("Cookie", cookie)).status).toBe(401);
  });

  it("is fine without a session", async () => {
    expect((await agent.post("/api/admin/logout")).status).toBe(204);
  });
});

describe("changing the password", () => {
  it("logs every other browser out, and keeps this one in", async () => {
    const other = request.agent(app);
    await logIn(agent);
    await logIn(other);

    const res = await agent
      .put("/api/admin/password")
      .send({ current: password, next: "a new long password" });

    expect(res.status).toBe(204);
    expect((await agent.get("/api/admin/me")).status).toBe(200);
    expect((await other.get("/api/admin/me")).status).toBe(401);
  });

  it("needs the current password", async () => {
    await logIn(agent);

    const res = await agent
      .put("/api/admin/password")
      .send({ current: "wrong password!", next: "a new long password" });

    expect(res.status).toBe(401);
    expect(res.body.code).toBe("ADMIN_LOGIN_FAILED");
    expect((await logIn(request.agent(app))).status).toBe(200);
  });

  it.each([["short"], ["p".repeat(201)]])("refuses %j as the new password", async (next) => {
    await logIn(agent);

    const res = await agent.put("/api/admin/password").send({ current: password, next });

    expect(res.status).toBe(400);
  });
});
