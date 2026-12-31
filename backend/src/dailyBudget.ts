import type { Db } from "./db.js";

// Cloudflare's free plan, for all visitors and both models together. A new day starts at 00:00 UTC.
export const NEURONS_A_DAY = 10_000;

export interface Counter {
  // Adds a whole number, which may be negative, and returns the new total.
  add(key: string, amount: number): Promise<number>;
}

// Says what a request really cost. Undefined: nobody knows.
export type Settle = (neurons: number | undefined) => Promise<void>;

// Takes the most that a request can cost, before it is sent: this way, requests at the same moment
// cannot spend the same neurons. Null: not enough is left today.
export async function reserveNeurons(counter: Counter, most: number): Promise<Settle | null> {
  const key = `neurons:${new Date().toISOString().slice(0, 10)}`;
  const reserved = Math.ceil(most);
  if ((await counter.add(key, reserved)) > NEURONS_A_DAY) {
    await counter.add(key, -reserved);
    return null;
  }

  return async (neurons) => {
    if (neurons === undefined) return; // the reservation stays
    try {
      await counter.add(key, Math.ceil(neurons) - reserved);
    } catch {
      // The answer is already there. The count is only too high until the end of the day.
    }
  };
}

// Counts in this process only. Used for tests and local development.
export class MemoryCounter implements Counter {
  private readonly totals = new Map<string, number>();

  async add(key: string, amount: number): Promise<number> {
    const total = (this.totals.get(key) ?? 0) + amount;
    this.totals.set(key, total);
    return total;
  }
}

export class PostgresCounter implements Counter {
  private readonly db: Db;

  constructor(db: Db) {
    this.db = db;
  }

  async add(key: string, amount: number): Promise<number> {
    const day = key.slice(key.indexOf(":") + 1); // "neurons:2026-12-31"
    const rows = await this.db.query<{ used: number }>(
      `insert into app.neurons as n (day, used) values ($1::text::date, $2::int)
       on conflict (day) do update set used = n.used + excluded.used
       returning used`,
      [day, amount],
    );
    return rows[0]!.used;
  }
}
