// Reviews and chats that the admin can read, kept for 30 days. There is no CV text, job
// description, file name or IP address here, and the id of a session cannot be read back.
import { createHash } from "node:crypto";
import type { AppDeps } from "../app.js";
import { toJson, type Db } from "../db.js";
import type { Reviews, Session, Turn } from "../session/types.js";

export type Conversation = { id: string; updatedAt: string; reviews: Reviews; turns: Turn[] };
export type ConversationSummary = {
  id: string;
  updatedAt: string;
  questionCount: number;
  firstQuestion: string; // at most 120 characters
};
type Content = Pick<Conversation, "reviews" | "turns">;
type Page = { items: ConversationSummary[]; hasMore: boolean };

export interface HistoryStore {
  // Creates the conversation or replaces its content.
  save(id: string, content: Content): Promise<void>;
  list(page: number): Promise<Page>; // the newest first, pages start at 0
  get(id: string): Promise<Conversation | null>;
  delete(id: string): Promise<void>;
}

const PAGE_SIZE = 20;
const KEEP_MS = 30 * 86_400_000;
const PREVIEW_CHARS = 120;

export const historyIdOf = (sessionId: string) =>
  createHash("sha256").update(sessionId).digest("hex").slice(0, 32);

// Saves what a session holds now. The user does not wait for it, and a failure changes nothing
// for them.
export function recordHistory(
  { history, keepAlive }: Pick<AppDeps, "history" | "keepAlive">,
  sessionId: string,
  { keepHistory, reviews, turns }: Session,
): void {
  if (!keepHistory) return;
  const work = history.save(historyIdOf(sessionId), { reviews, turns }).catch(() => {
    console.error({ code: "HISTORY_NOT_SAVED" }); // never the error: it can quote the chat
  });
  keepAlive(work);
}

const cutoff = () => new Date(Date.now() - KEEP_MS).toISOString();
// Cut between characters, so an emoji is never halved.
const preview = (question: string) => Array.from(question).slice(0, PREVIEW_CHARS).join("");

// Keeps conversations in this process only. Used for tests and local development.
export class MemoryHistoryStore implements HistoryStore {
  private readonly entries = new Map<string, Conversation>();

  async save(id: string, content: Content): Promise<void> {
    const updatedAt = new Date().toISOString();
    // Saves are not waited for, so an older one can arrive after a newer one.
    if ((this.entries.get(id)?.updatedAt ?? "") > updatedAt) return;
    this.entries.set(id, structuredClone({ id, updatedAt, ...content }));
  }

  async list(page: number): Promise<Page> {
    const all = [...this.entries.values()]
      .filter(({ updatedAt }) => updatedAt > cutoff())
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    const items = all.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
    return {
      items: items.map(({ id, updatedAt, turns }) => ({
        id,
        updatedAt,
        questionCount: turns.length,
        firstQuestion: preview(turns[0]?.question ?? ""),
      })),
      hasMore: all.length > (page + 1) * PAGE_SIZE,
    };
  }

  async get(id: string): Promise<Conversation | null> {
    const entry = this.entries.get(id);
    return entry && entry.updatedAt > cutoff() ? structuredClone(entry) : null;
  }

  async delete(id: string): Promise<void> {
    this.entries.delete(id);
  }
}

export class PostgresHistoryStore implements HistoryStore {
  private readonly db: Db;

  constructor(db: Db) {
    this.db = db;
  }

  async save(id: string, { reviews, turns }: Content): Promise<void> {
    await this.db.query(
      `insert into app.conversations as c (id, reviews, turns, updated_at)
       values ($1, $2::text::jsonb, $3::text::jsonb, $4::timestamptz)
       on conflict (id) do update set
         reviews = excluded.reviews, turns = excluded.turns, updated_at = excluded.updated_at
       where c.updated_at <= excluded.updated_at`,
      [id, toJson(reviews), toJson(turns), new Date().toISOString()],
    );
  }

  async list(page: number): Promise<Page> {
    // One more than a page, to know whether there is another.
    const rows = await this.db.query<Omit<ConversationSummary, "updatedAt"> & { updatedAt: Date }>(
      `select id, updated_at as "updatedAt", jsonb_array_length(turns) as "questionCount",
         coalesce(turns -> 0 ->> 'question', '') as "firstQuestion"
       from app.conversations where updated_at > $1::timestamptz
       order by updated_at desc, id limit $2::int offset $3::int`,
      [cutoff(), PAGE_SIZE + 1, page * PAGE_SIZE],
    );
    return {
      items: rows.slice(0, PAGE_SIZE).map((row) => ({
        ...row,
        updatedAt: row.updatedAt.toISOString(),
        firstQuestion: preview(row.firstQuestion),
      })),
      hasMore: rows.length > PAGE_SIZE,
    };
  }

  async get(id: string): Promise<Conversation | null> {
    const [row] = await this.db.query<Content & { updatedAt: Date }>(
      `select reviews, turns, updated_at as "updatedAt" from app.conversations
       where id = $1 and updated_at > $2::timestamptz`,
      [id, cutoff()],
    );
    if (!row) return null;
    const { reviews, turns, updatedAt } = row;
    return { id, updatedAt: updatedAt.toISOString(), reviews, turns };
  }

  async delete(id: string): Promise<void> {
    await this.db.query("delete from app.conversations where id = $1", [id]);
  }
}
