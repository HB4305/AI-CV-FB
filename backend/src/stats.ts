// Daily totals of what happens in the app, for its owner. Only names of events are stored: no IP
// address, no session id and no text from a CV, a question or an answer.
import { AppError, type ErrorCode } from "./errors.js";

export type Vote = `feedback:${"review" | "answer"}:${"yes" | "no"}`;
type Counted = "upload" | "review" | "translation" | "question" | "first_question" | Vote;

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

// The part of the Upstash client this store needs.
interface Transaction {
  hincrby(key: string, field: string, amount: number): Transaction;
  expire(key: string, seconds: number, option: "NX"): Transaction;
  exec(): Promise<unknown[]>;
}

export class RedisTallyStore implements TallyStore {
  private readonly redis: {
    multi(): Transaction;
    hgetall(key: string): Promise<Record<string, unknown> | null>;
  };

  constructor(redis: RedisTallyStore["redis"]) {
    this.redis = redis;
  }

  async increment(key: string, field: string, ttlSeconds: number): Promise<void> {
    await this.redis.multi().hincrby(key, field, 1).expire(key, ttlSeconds, "NX").exec();
  }

  async read(key: string): Promise<Record<string, number>> {
    try {
      const fields = await this.redis.hgetall(key);
      return Object.fromEntries(
        Object.entries(fields ?? {}).map(([name, value]) => [name, Number(value)]),
      );
    } catch {
      throw new AppError("STORAGE_UNAVAILABLE");
    }
  }
}
