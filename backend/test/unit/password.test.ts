import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "../../src/admin/password.js";

describe("admin passwords", () => {
  it("are recognised again, and only the right one", async () => {
    const stored = await hashPassword("correct horse battery");

    expect(await verifyPassword("correct horse battery", stored)).toBe(true);
    expect(await verifyPassword("correct horse batterz", stored)).toBe(false);
  });

  it("are stored as a salted hash, different every time", async () => {
    const first = await hashPassword("correct horse battery");
    const second = await hashPassword("correct horse battery");

    expect(first).toMatch(/^[\w-]{22}\.[\w-]{43}$/);
    expect(second).not.toBe(first);
  });

  it.each([[""], ["no-dot"], ["."], ["abc.def"]])("match nothing when the stored text is %j", async (stored) => {
    expect(await verifyPassword("", stored)).toBe(false);
  });
});
