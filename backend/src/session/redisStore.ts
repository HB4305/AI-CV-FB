import { randomUUID } from "node:crypto";
import { AppError } from "../errors.js";
import { SESSION_TTL_SECONDS, type Session, type SessionStore } from "./types.js";

// ex: seconds until the key expires. xx: write only if the key already exists.
type SetOptions = { ex: number } | { ex: number; xx: true };

// The Redis commands this store needs. The Upstash client has them, and so does the test fake.
export interface RedisClient {
  set(key: string, value: Session, options: SetOptions): Promise<unknown>;
  getex(key: string, options: { ex: number }): Promise<Session | null>;
  del(key: string): Promise<unknown>;
}

export class RedisStore implements SessionStore {
  private readonly redis: RedisClient;

  constructor(redis: RedisClient) {
    this.redis = redis;
  }

  async create(cvText: string, jobDescription?: string): Promise<string> {
    const id = randomUUID();
    const session: Session = { cvText, jobDescription, reviews: {}, turns: [] };
    await run(this.redis.set(keyOf(id), session, { ex: SESSION_TTL_SECONDS }));
    return id;
  }

  // GETEX reads the session and restarts its timer in one command.
  async get(id: string): Promise<Session | null> {
    const session = await run(this.redis.getex(keyOf(id), { ex: SESSION_TTL_SECONDS }));
    // A session saved before reviews had a language has none here.
    return session && { ...session, reviews: session.reviews ?? {} };
  }

  async update(id: string, change: (session: Session) => Session): Promise<boolean> {
    const session = await this.get(id);
    if (!session) return false;

    // XX writes only if the key still exists, so a session deleted in the meantime stays deleted.
    const options = { xx: true, ex: SESSION_TTL_SECONDS } as const;
    const result = await run(this.redis.set(keyOf(id), change(session), options));
    return result !== null;
  }

  async delete(id: string): Promise<void> {
    await run(this.redis.del(keyOf(id)));
  }
}

function keyOf(id: string): string {
  return "session:" + id;
}

async function run<T>(command: Promise<T>): Promise<T> {
  try {
    return await command;
  } catch {
    // Drop the original error: Upstash puts the whole command, with the CV text, in its message.
    throw new AppError("STORAGE_UNAVAILABLE");
  }
}
