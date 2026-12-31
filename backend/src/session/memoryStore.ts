import { randomUUID } from "node:crypto";
import { SESSION_TTL_SECONDS, type Session, type SessionExtra, type SessionStore } from "./types.js";

type Entry = { session: Session; expiresAt: number };

// Keeps sessions in this process only. Used for tests and local development.
export class MemoryStore implements SessionStore {
  private readonly entries = new Map<string, Entry>();

  async create(
    cvText: string,
    jobDescription?: string,
    keepHistory?: boolean,
    extra?: SessionExtra,
  ): Promise<string> {
    const id = randomUUID();
    this.write(id, { cvText, jobDescription, reviews: {}, turns: [], keepHistory, ...extra });
    return id;
  }

  async get(id: string): Promise<Session | null> {
    const session = this.read(id);
    if (session) this.write(id, session); // restart the timer
    return session;
  }

  async update(id: string, change: (session: Session) => Session): Promise<boolean> {
    const session = this.read(id);
    if (!session) return false;

    const changed = change(session);
    // Check again: the session may have been deleted while it was being changed.
    if (!this.read(id)) return false;
    this.write(id, changed);
    return true;
  }

  async delete(id: string): Promise<void> {
    this.entries.delete(id);
  }

  // Sessions are copied in and out, so callers can only change them with update().
  private read(id: string): Session | null {
    const entry = this.entries.get(id);
    if (!entry) return null;
    if (Date.now() >= entry.expiresAt) {
      this.entries.delete(id);
      return null;
    }
    return structuredClone(entry.session);
  }

  private write(id: string, session: Session): void {
    this.entries.set(id, {
      session: structuredClone(session),
      expiresAt: Date.now() + SESSION_TTL_SECONDS * 1_000,
    });
  }
}
