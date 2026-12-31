import { AppError } from "./errors.js";

// Cloudflare's free plan, for all visitors and both models together. A new day starts at 00:00 UTC.
export const NEURONS_A_DAY = 10_000;
// The key has the date in it, so its expiry only has to clean it up.
const TWO_DAYS = 172_800;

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

// The part of the Upstash client this counter needs: commands sent and run together.
interface Transaction {
  incrby(key: string, amount: number): Transaction;
  expire(key: string, seconds: number, option: "NX"): Transaction;
  exec(): Promise<unknown[]>;
}

export class RedisCounter implements Counter {
  private readonly redis: { multi(): Transaction };

  constructor(redis: { multi(): Transaction }) {
    this.redis = redis;
  }

  async add(key: string, amount: number): Promise<number> {
    try {
      const [total] = await this.redis
        .multi()
        .incrby(key, amount)
        .expire(key, TWO_DAYS, "NX")
        .exec();
      return Number(total);
    } catch {
      throw new AppError("STORAGE_UNAVAILABLE");
    }
  }
}
