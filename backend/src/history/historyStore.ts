// Reviews and chats that the admin can read, kept for 30 days. There is no CV text, job
// description, file name or IP address here, and the id of a session cannot be read back.
// `visitor` is the hash of a random cookie: it only says which chats came from one browser.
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
// The conversations of one browser. `visitor` is null when the browser is not known.
export type Group = {
  visitor: string | null;
  updatedAt: string; // of the latest conversation
  conversations: ConversationSummary[]; // the newest first
};
type Content = Pick<Conversation, "reviews" | "turns"> & { visitor?: string };
type Page = { groups: Group[]; hasMore: boolean };

export interface HistoryStore {
  // Creates the conversation or replaces its content.
  save(id: string, content: Content): Promise<void>;
  list(page: number): Promise<Page>; // 20 groups, the latest first, pages start at 0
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
  { keepHistory, reviews, turns, visitor }: Session,
): void {
  if (!keepHistory) return;
  const work = history.save(historyIdOf(sessionId), { reviews, turns, visitor }).catch(() => {
    console.error({ code: "HISTORY_NOT_SAVED" }); // never the error: it can quote the chat
  });
  keepAlive(work);
}

const cutoff = () => new Date(Date.now() - KEEP_MS).toISOString();
// Cut between characters, so an emoji is never halved.
const preview = (question: string) => Array.from(question).slice(0, PREVIEW_CHARS).join("");

// Keeps conversations in this process only. Used for tests and local development.
export class MemoryHistoryStore implements HistoryStore {
  private readonly entries = new Map<string, Conversation & { visitor?: string }>();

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
    // Newest first, so each group is met first at its latest conversation.
    const groups = new Map<string, Group>();
    for (const { id, visitor = null, updatedAt, turns } of all) {
      const group = groups.get(visitor ?? id) ?? { visitor, updatedAt, conversations: [] };
      groups.set(visitor ?? id, group);
      group.conversations.push({
        id,
        updatedAt,
        questionCount: turns.length,
        firstQuestion: preview(turns[0]?.question ?? ""),
      });
    }
    return {
      groups: [...groups.values()].slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE),
      hasMore: groups.size > (page + 1) * PAGE_SIZE,
    };
  }

  async get(id: string): Promise<Conversation | null> {
    const entry = this.entries.get(id);
    if (!entry || entry.updatedAt <= cutoff()) return null;
    const { updatedAt, reviews, turns } = entry; // the browser is not part of a conversation
    return structuredClone({ id, updatedAt, reviews, turns });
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

  async save(id: string, { reviews, turns, visitor }: Content): Promise<void> {
    await this.db.query(
      `insert into app.conversations as c (id, reviews, turns, updated_at, visitor)
       values ($1, $2::text::jsonb, $3::text::jsonb, $4::timestamptz, $5)
       on conflict (id) do update set
         reviews = excluded.reviews, turns = excluded.turns, updated_at = excluded.updated_at,
         visitor = excluded.visitor
       where c.updated_at <= excluded.updated_at`,
      [id, toJson(reviews), toJson(turns), new Date().toISOString(), visitor ?? null],
    );
  }

  async list(page: number): Promise<Page> {
    // One group more than a page, to know whether there is another.
    const rows = await this.db.query<
      Omit<ConversationSummary, "updatedAt"> & {
        group: string;
        visitor: string | null;
        updatedAt: Date;
      }
    >(
      `with chosen as (
         select coalesce(visitor, id) as "group", max(updated_at) as last
         from app.conversations where updated_at > $1::timestamptz
         group by 1 order by 2 desc, 1 limit $2::int offset $3::int
       )
       select chosen."group", c.visitor, c.id, c.updated_at as "updatedAt",
         jsonb_array_length(c.turns) as "questionCount",
         coalesce(c.turns -> 0 ->> 'question', '') as "firstQuestion"
       from chosen join app.conversations c
         on coalesce(c.visitor, c.id) = chosen."group" and c.updated_at > $1::timestamptz
       order by chosen.last desc, chosen."group", c.updated_at desc, c.id`,
      [cutoff(), PAGE_SIZE + 1, page * PAGE_SIZE],
    );
    const groups = new Map<string, Group>();
    for (const { group, visitor, id, updatedAt, questionCount, firstQuestion } of rows) {
      const at = updatedAt.toISOString();
      const found = groups.get(group) ?? { visitor, updatedAt: at, conversations: [] };
      groups.set(group, found);
      const summary = { id, updatedAt: at, questionCount, firstQuestion: preview(firstQuestion) };
      found.conversations.push(summary);
    }
    return { groups: [...groups.values()].slice(0, PAGE_SIZE), hasMore: groups.size > PAGE_SIZE };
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
