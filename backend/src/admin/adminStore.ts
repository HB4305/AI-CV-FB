// Admin accounts and their login sessions. A session is known by a random token in a cookie.
// Only the hash of the token is kept, so reading the database logs nobody in.
import { createHash, randomBytes } from "node:crypto";
import type { Db } from "../db.js";

// A login lasts this long, however much it is used.
export const ADMIN_SESSION_SECONDS = 28_800;

// `version` goes up when the password changes. Sessions of an older version no longer count.
export type AdminAccount = { username: string; passwordHash: string; version: number };
type AdminSession = { username: string; version: number };

export interface AdminStore {
  getAccount(username: string): Promise<AdminAccount | null>;
  // Creates the account or replaces it.
  saveAccount(account: AdminAccount): Promise<void>;
  // Returns the token of the new session.
  createSession(username: string, version: number): Promise<string>;
  getSession(token: string): Promise<AdminSession | null>;
  deleteSession(token: string): Promise<void>;
}

const newToken = () => randomBytes(32).toString("base64url");
const hashOf = (token: string) => createHash("sha256").update(token).digest("hex");
const expiry = () => Date.now() + ADMIN_SESSION_SECONDS * 1_000;

// Keeps everything in this process only. Used for tests and local development.
export class MemoryAdminStore implements AdminStore {
  private readonly accounts = new Map<string, AdminAccount>();
  private readonly sessions = new Map<string, AdminSession & { expiresAt: number }>();

  async getAccount(username: string): Promise<AdminAccount | null> {
    const account = this.accounts.get(username);
    return account ? { ...account } : null;
  }

  async saveAccount(account: AdminAccount): Promise<void> {
    this.accounts.set(account.username, { ...account });
  }

  async createSession(username: string, version: number): Promise<string> {
    const token = newToken();
    this.sessions.set(hashOf(token), { username, version, expiresAt: expiry() });
    return token;
  }

  async getSession(token: string): Promise<AdminSession | null> {
    const session = this.sessions.get(hashOf(token));
    if (!session || Date.now() >= session.expiresAt) return null;
    return { username: session.username, version: session.version };
  }

  async deleteSession(token: string): Promise<void> {
    this.sessions.delete(hashOf(token));
  }
}

export class PostgresAdminStore implements AdminStore {
  private readonly db: Db;

  constructor(db: Db) {
    this.db = db;
  }

  async getAccount(username: string): Promise<AdminAccount | null> {
    const [row] = await this.db.query<AdminAccount>(
      `select username, password_hash as "passwordHash", version from app.admins where username = $1`,
      [username],
    );
    return row ?? null;
  }

  async saveAccount({ username, passwordHash, version }: AdminAccount): Promise<void> {
    await this.db.query(
      `insert into app.admins (username, password_hash, version) values ($1, $2, $3::int)
       on conflict (username) do update set
         password_hash = excluded.password_hash, version = excluded.version`,
      [username, passwordHash, version],
    );
  }

  async createSession(username: string, version: number): Promise<string> {
    const token = newToken();
    await this.db.query(
      "insert into app.admin_sessions (token_hash, username, version, expires_at) values ($1, $2, $3::int, $4::timestamptz)",
      [hashOf(token), username, version, new Date(expiry()).toISOString()],
    );
    return token;
  }

  async getSession(token: string): Promise<AdminSession | null> {
    const [row] = await this.db.query<AdminSession>(
      "select username, version from app.admin_sessions where token_hash = $1 and expires_at > $2::timestamptz",
      [hashOf(token), new Date().toISOString()],
    );
    return row ?? null;
  }

  async deleteSession(token: string): Promise<void> {
    await this.db.query("delete from app.admin_sessions where token_hash = $1", [hashOf(token)]);
  }
}
