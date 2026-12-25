import { AppError } from "./errors.js";

export type Bucket = "upload" | "ai";
type HitResult = { allowed: boolean; retryAfterSeconds: number };

export interface RateLimiter {
  // Counts one request and says whether it is allowed.
  hit(bucket: Bucket, ip: string): Promise<HitResult>;
}

const LIMITS: Record<Bucket, number> = { upload: 10, ai: 40 };
const WINDOW_SECONDS = 3_600;

function keyOf(bucket: Bucket, ip: string): string {
  return `limit:${bucket}:${ip}`;
}

function toResult(bucket: Bucket, count: number, secondsLeft: number): HitResult {
  const allowed = count <= LIMITS[bucket];
  return { allowed, retryAfterSeconds: allowed ? 0 : secondsLeft };
}

// Counts in this process only. Used for tests and local development.
export class MemoryRateLimiter implements RateLimiter {
  private readonly counters = new Map<string, { count: number; expiresAt: number }>();

  async hit(bucket: Bucket, ip: string): Promise<HitResult> {
    const key = keyOf(bucket, ip);
    const now = Date.now();

    let counter = this.counters.get(key);
    if (!counter || now >= counter.expiresAt) {
      counter = { count: 0, expiresAt: now + WINDOW_SECONDS * 1_000 };
      this.counters.set(key, counter);
    }
    counter.count += 1;

    return toResult(bucket, counter.count, Math.ceil((counter.expiresAt - now) / 1_000));
  }
}

// The part of the Upstash client this limiter needs: commands sent and run together.
interface Transaction {
  incr(key: string): Transaction;
  expire(key: string, seconds: number, option: "NX"): Transaction;
  ttl(key: string): Transaction;
  exec(): Promise<unknown[]>;
}

export class RedisRateLimiter implements RateLimiter {
  private readonly redis: { multi(): Transaction };

  constructor(redis: { multi(): Transaction }) {
    this.redis = redis;
  }

  async hit(bucket: Bucket, ip: string): Promise<HitResult> {
    const key = keyOf(bucket, ip);
    try {
      // One transaction, so a counter can never be left without an expiry.
      // NX sets the expiry only once, so trying again does not extend the wait.
      const [count, , secondsLeft] = await this.redis
        .multi()
        .incr(key)
        .expire(key, WINDOW_SECONDS, "NX")
        .ttl(key)
        .exec();
      return toResult(bucket, Number(count), Number(secondsLeft));
    } catch {
      // Drop the original error: Upstash puts the whole command, with the IP, in its message.
      throw new AppError("STORAGE_UNAVAILABLE");
    }
  }
}
