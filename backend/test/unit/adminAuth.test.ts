import { beforeEach, describe, expect, it } from "vitest";
import { MemoryAdminStore, PostgresAdminStore } from "../../src/admin/adminStore.js";
import { changePassword, createAdmin, currentAdmin, login } from "../../src/admin/auth.js";
import { testDb } from "../helpers/testDb.js";

let store: MemoryAdminStore;
let password: string;
beforeEach(async () => {
  store = new MemoryAdminStore();
  password = await createAdmin(store, "alex");
});

describe("createAdmin", () => {
  it("makes a random password of 24 characters", async () => {
    expect(password).toMatch(/^[\w-]{24}$/);
    expect(await createAdmin(store, "sam")).not.toBe(password);
  });

  it.each([["ab"], ["a b c"], ["a".repeat(33)], ["ơi-ơi"]])("refuses the name %j", async (name) => {
    await expect(createAdmin(store, name)).rejects.toThrow("3 to 32");
  });

  it("gives an existing admin a new password and ends their sessions", async () => {
    const token = (await login(store, "alex", password))!;
    const next = await createAdmin(store, " Alex ");

    expect(await currentAdmin(store, token)).toBeNull();
    expect(await login(store, "alex", password)).toBeNull();
    expect(await login(store, "alex", next)).not.toBeNull();
  });
});

describe("login", () => {
  it("opens a session for the right name and password", async () => {
    const token = await login(store, "  ALEX ", password);

    expect(await currentAdmin(store, token!)).toMatchObject({ username: "alex" });
  });

  it("opens nothing for a wrong name or password", async () => {
    expect(await login(store, "alex", "wrong password!")).toBeNull();
    expect(await login(store, "sam", password)).toBeNull();
    expect(await currentAdmin(store, undefined)).toBeNull();
    expect(await currentAdmin(store, "made-up")).toBeNull();
  });
});

// Postgres refuses a null character. That error would count as a problem of the server, and
// enough of them email the owner.
it("treats a name that no admin can have as unknown, without asking the database", async () => {
  const database = new PostgresAdminStore(await testDb());

  await expect(login(database, "al\u0000ex", "a password")).resolves.toBeNull();
});

describe("changePassword", () => {
  it("ends every old session and returns a new one", async () => {
    const old = (await login(store, "alex", password))!;
    const account = (await currentAdmin(store, old))!;

    const token = await changePassword(store, account, password, "a new long password");

    expect(await currentAdmin(store, old)).toBeNull();
    expect(await currentAdmin(store, token!)).toMatchObject({ username: "alex" });
    expect(await login(store, "alex", "a new long password")).not.toBeNull();
  });

  it("changes nothing when the current password is wrong", async () => {
    const token = (await login(store, "alex", password))!;
    const account = (await currentAdmin(store, token))!;

    expect(await changePassword(store, account, "wrong password!", "a new long password")).toBeNull();
    expect(await currentAdmin(store, token)).not.toBeNull();
    expect(await login(store, "alex", password)).not.toBeNull();
  });
});
