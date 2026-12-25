import { expect, test } from "vitest";
import { testApp } from "../helpers/testApp.js";

test("GET /api/health returns ok", async () => {
  const res = await testApp().agent.get("/api/health");
  expect(res.status).toBe(200);
  expect(res.body).toEqual({ status: "ok" });
});
