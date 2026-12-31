// Who may use the admin API.
import { randomBytes } from "node:crypto";
import type { AdminAccount, AdminStore } from "./adminStore.js";
import { hashPassword, verifyPassword } from "./password.js";

const USERNAME = /^[a-z0-9_-]{3,32}$/;
// The hash of no password. An unknown name is checked against it, so that it takes as long as a
// wrong password and does not show which names exist.
const NOBODY = `${"A".repeat(22)}.${"A".repeat(43)}`;

export const normalizeUsername = (username: string) => username.trim().toLowerCase();

// Returns the token of a new session, or null when the name or the password is wrong.
export async function login(
  store: AdminStore,
  username: string,
  password: string,
): Promise<string | null> {
  const name = normalizeUsername(username);
  // A name that cannot exist is not looked up: it can hold characters the database refuses.
  const account = USERNAME.test(name) ? await store.getAccount(name) : null;
  const right = await verifyPassword(password, account?.passwordHash ?? NOBODY);
  return account && right ? store.createSession(account.username, account.version) : null;
}

export async function currentAdmin(
  store: AdminStore,
  token: string | undefined,
): Promise<AdminAccount | null> {
  const session = token ? await store.getSession(token) : null;
  const account = session ? await store.getAccount(session.username) : null;
  return account && account.version === session!.version ? account : null;
}

// Ends every session of the account and returns the token of a new one. Null: `current` is wrong.
export async function changePassword(
  store: AdminStore,
  account: AdminAccount,
  current: string,
  next: string,
): Promise<string | null> {
  if (!(await verifyPassword(current, account.passwordHash))) return null;

  const version = account.version + 1;
  await store.saveAccount({ ...account, passwordHash: await hashPassword(next), version });
  return store.createSession(account.username, version);
}

// Creates an admin, or gives an existing one a new password. Returns the password, which is not
// stored anywhere.
export async function createAdmin(store: AdminStore, username: string): Promise<string> {
  const name = normalizeUsername(username);
  if (!USERNAME.test(name)) {
    throw new Error("The name must be 3 to 32 characters: a-z, 0-9, _ or -.");
  }
  const password = randomBytes(18).toString("base64url"); // 24 characters
  const version = ((await store.getAccount(name))?.version ?? 0) + 1;
  await store.saveAccount({ username: name, passwordHash: await hashPassword(password), version });
  return password;
}
