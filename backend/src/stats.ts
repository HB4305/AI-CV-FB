// Daily totals of what happens in the app, for its owner. Only names of events are stored: no IP
// address, no session id and no text from a CV, a question or an answer.
import type { Db } from "./db.js";
import type { ErrorCode } from "./errors.js";

export type Vote = `feedback:${"review" | "answer"}:${"yes" | "no"}`;
type Counted = "upload" | "review" | "translation" | "question" | "first_question" | "draft" | Vote;

const DAY = 86_400;
const HOUR_MS = 3_600_000;

// Errors that are the app's fault or a provider's, not the user's.
const SERVER_ERRORS: ErrorCode[] = [
  "AI_UNAVAILABLE",
  "AI_RATE_LIMITED",
  "AI_INTERRUPTED",
  "DAILY_LIMIT_REACHED",
  "STORAGE_UNAVAILABLE",
  "INTERNAL",
];
const PROBLEM_AT = 3; // fewer can be one user pressing Retry once

// What the admin page shows of one day.
export type DayUsage = {
  date: string;
  upload: number;
  review: number;
  translation: number;
  question: number;
  asked: number; // uploads that got at least one question
  helpful: number;
  notHelpful: number;
  serverErrors: number;
};

export interface TallyStore {
  // Adds 1 to a field of a key. The key is deleted `ttlSeconds` after its first count.
  increment(key: string, field: string, ttlSeconds: number): Promise<void>;
  read(key: string): Promise<Record<string, number>>;
}

export class Stats {
  private readonly store: TallyStore;
  private readonly keepAlive: (work: Promise<unknown>) => void;

  constructor(store: TallyStore, keepAlive: (work: Promise<unknown>) => void = () => {}) {
    this.store = store;
    this.keepAlive = keepAlive;
  }

  count(event: Counted): void {
    this.add(`stats:${dayOf(new Date())}`, event, 90 * DAY);
  }

  error(code: ErrorCode): void {
    this.add(`stats:${dayOf(new Date())}`, `error:${code}`, 90 * DAY);
    if (SERVER_ERRORS.includes(code)) this.add(problemKey(new Date()), code, 2 * DAY);
  }

  // The server errors of this hour and the one before it, if there were enough to matter.
  async problems(): Promise<string[]> {
    const now = Date.now();
    const hours = await Promise.all(
      [now - HOUR_MS, now].map((time) => this.store.read(problemKey(new Date(time)))),
    );
    const total = hours.flatMap(Object.values).reduce((sum, count) => sum + count, 0);
    return total < PROBLEM_AT ? [] : [...new Set(hours.flatMap(Object.keys))].sort();
  }

  // The newest day first. Days are UTC.
  async days(count: number): Promise<({ date: string } & Record<string, number | string>)[]> {
    const dates = Array.from({ length: count }, (_, i) =>
      dayOf(new Date(Date.now() - i * DAY * 1_000)),
    );
    return Promise.all(
      dates.map(async (date) => ({ date, ...(await this.store.read(`stats:${date}`)) })),
    );
  }

  // Like `days`, with every number present. The mistakes of users are left out of the errors.
  async usage(count: number): Promise<DayUsage[]> {
    return (await this.days(count)).map((day) => {
      const of = (field: string) => Number(day[field] ?? 0);
      return {
        date: day.date,
        upload: of("upload"),
        review: of("review"),
        translation: of("translation"),
        question: of("question"),
        asked: of("first_question"),
        helpful: of("feedback:review:yes") + of("feedback:answer:yes"),
        notHelpful: of("feedback:review:no") + of("feedback:answer:no"),
        serverErrors: SERVER_ERRORS.reduce((sum, code) => sum + of(`error:${code}`), 0),
      };
    });
  }

  // Counting must never fail a request or make it wait.
  private add(key: string, field: string, ttlSeconds: number): void {
    const work = this.store.increment(key, field, ttlSeconds).catch(() => {
      console.error({ code: "STATS_FAILED" });
    });
    this.keepAlive(work);
  }
}

const dayOf = (time: Date) => time.toISOString().slice(0, 10);
const problemKey = (time: Date) => `problems:${time.toISOString().slice(0, 13)}`;

// Counts in this process only. Used for tests and local development.
export class MemoryTallyStore implements TallyStore {
  private readonly keys = new Map<string, Record<string, number>>();

  async increment(key: string, field: string): Promise<void> {
    const fields = this.keys.get(key) ?? {};
    this.keys.set(key, { ...fields, [field]: (fields[field] ?? 0) + 1 });
  }

  async read(key: string): Promise<Record<string, number>> {
    return { ...this.keys.get(key) };
  }
}

export class PostgresTallyStore implements TallyStore {
  private readonly db: Db;

  constructor(db: Db) {
    this.db = db;
  }

  async increment(key: string, field: string, ttlSeconds: number): Promise<void> {
    await this.db.query(
      `insert into app.tallies as t (key, field, count, expires_at) values ($1, $2, 1, $3::timestamptz)
       on conflict (key, field) do update set count = t.count + 1`,
      [key, field, new Date(Date.now() + ttlSeconds * 1_000).toISOString()],
    );
  }

  async read(key: string): Promise<Record<string, number>> {
    const rows = await this.db.query<{ field: string; count: number }>(
      "select field, count from app.tallies where key = $1 and expires_at > $2::timestamptz",
      [key, new Date().toISOString()],
    );
    return Object.fromEntries(rows.map(({ field, count }) => [field, count]));
  }
}
