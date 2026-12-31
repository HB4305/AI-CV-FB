import { createHash, randomUUID } from "node:crypto";
import { toJson, type Db } from "../db.js";
import { AppError } from "../errors.js";
import { SESSION_TTL_SECONDS, type Session, type SessionExtra, type SessionStore } from "./types.js";

// How often a change is tried again when another request saved first.
const ATTEMPTS = 3;

// The table holds the hash of the session id, so reading it opens nobody's session.
const hashOf = (id: string) => createHash("sha256").update(id).digest("hex");

export class PostgresStore implements SessionStore {
  private readonly db: Db;

  constructor(db: Db) {
    this.db = db;
  }

  async create(
    cvText: string,
    jobDescription?: string,
    keepHistory?: boolean,
    extra?: SessionExtra,
  ): Promise<string> {
    const id = randomUUID();
    const session: Session = {
      cvText,
      jobDescription,
      reviews: {},
      turns: [],
      keepHistory,
      ...extra,
    };
    await this.db.query(
      "insert into app.sessions (id_hash, data, expires_at) values ($1, $2::text::jsonb, $3::timestamptz)",
      [hashOf(id), toJson(session), expiry()],
    );
    return id;
  }

  // One command reads the session and restarts its timer.
  async get(id: string): Promise<Session | null> {
    const [row] = await this.db.query<{ data: Session }>(
      "update app.sessions set expires_at = $2::timestamptz where id_hash = $1 and expires_at > $3::timestamptz returning data",
      [hashOf(id), expiry(), now()],
    );
    return row?.data ?? null;
  }

  // Writes only if nobody else has written since the read, so two tabs cannot lose a turn.
  // An update never creates a row, so a session deleted in the meantime stays deleted.
  async update(id: string, change: (session: Session) => Session): Promise<boolean> {
    const hash = hashOf(id);
    for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
      const [row] = await this.db.query<{ data: Session; version: number }>(
        "select data, version from app.sessions where id_hash = $1 and expires_at > $2::timestamptz",
        [hash, now()],
      );
      if (!row) return false;

      const saved = await this.db.query(
        "update app.sessions set data = $3::text::jsonb, version = version + 1, expires_at = $4::timestamptz where id_hash = $1 and version = $2::int and expires_at > $5::timestamptz returning version",
        [hash, row.version, toJson(change(row.data)), expiry(), now()],
      );
      if (saved.length > 0) return true;
    }
    throw new AppError("STORAGE_UNAVAILABLE");
  }

  async delete(id: string): Promise<void> {
    await this.db.query("delete from app.sessions where id_hash = $1", [hashOf(id)]);
  }
}

// The time comes from the app, not from the database, so that tests can move the clock.
const now = () => new Date().toISOString();
const expiry = () => new Date(Date.now() + SESSION_TTL_SECONDS * 1_000).toISOString();
