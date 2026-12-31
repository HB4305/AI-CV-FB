// The prompt that an admin saved. Without one, the app uses SYSTEM_PROMPT from the code.
import type { Db } from "../db.js";
import { SYSTEM_PROMPT } from "./prompts.js";

// `body` null: back to the prompt in the code.
export type PromptVersion = {
  id: number;
  body: string | null;
  createdBy: string;
  createdAt: string;
};

export interface PromptStore {
  current(): Promise<string | null>; // null: use the prompt in the code
  save(body: string | null, by: string): Promise<void>;
  versions(): Promise<PromptVersion[]>; // the newest first, at most 20
}

const SHOWN = 20;

// The prompt for an AI request. A database problem must not stop a review or a chat.
export async function currentPrompt(store: PromptStore): Promise<string> {
  try {
    return (await store.current()) ?? SYSTEM_PROMPT;
  } catch {
    console.error({ code: "PROMPT_UNAVAILABLE" });
    return SYSTEM_PROMPT;
  }
}

// Keeps the versions in this process only. Used for tests and local development.
export class MemoryPromptStore implements PromptStore {
  private readonly saved: PromptVersion[] = []; // the newest first

  async current(): Promise<string | null> {
    return this.saved[0]?.body ?? null;
  }

  async save(body: string | null, by: string): Promise<void> {
    const id = this.saved.length + 1;
    this.saved.unshift({ id, body, createdBy: by, createdAt: new Date().toISOString() });
  }

  async versions(): Promise<PromptVersion[]> {
    return structuredClone(this.saved.slice(0, SHOWN));
  }
}

export class PostgresPromptStore implements PromptStore {
  private readonly db: Db;

  constructor(db: Db) {
    this.db = db;
  }

  async current(): Promise<string | null> {
    const [row] = await this.db.query<{ body: string | null }>(
      "select body from app.prompts order by id desc limit 1",
    );
    return row?.body ?? null;
  }

  async save(body: string | null, by: string): Promise<void> {
    await this.db.query(
      "insert into app.prompts (body, created_by, created_at) values ($1, $2, $3::timestamptz)",
      [body, by, new Date().toISOString()],
    );
  }

  async versions(): Promise<PromptVersion[]> {
    const rows = await this.db.query<Omit<PromptVersion, "createdAt"> & { createdAt: Date }>(
      `select id::int as id, body, created_by as "createdBy", created_at as "createdAt"
       from app.prompts order by app.prompts.id desc limit $1::int`,
      [SHOWN],
    );
    return rows.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() }));
  }
}
