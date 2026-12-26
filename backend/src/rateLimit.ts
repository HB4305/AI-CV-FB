import type { ProviderName } from "./ai/types.js";
import { AppError } from "./errors.js";

export type Bucket = "upload" | "ai" | ProviderName;
type HitResult = { allowed: boolean; retryAfterSeconds: number };

export interface RateLimiter {
  // Counts one request and says whether it is allowed. `who` is an IP address, or a day.
  hit(bucket: Bucket, who: string): Promise<HitResult>;
}

const HOUR = 3_600;
// A daily counter has the date in its key, so its expiry only has to clean it up.
const TWO_DAYS = 172_800;

const LIMITS: Record<Bucket, { max: number; seconds: number }> = {
  // For each IP address.
  upload: { max: 10, seconds: HOUR },
  ai: { max: 40, seconds: HOUR },
  // For all visitors together: requests in one day of the provider's free plan.
  // Gemini's free plan: 500 requests a day for gemini-3.5-flash-lite (AI Studio, 2026-12-26).
  gemini: { max: 500, seconds: TWO_DAYS },
  // 10,000 neurons a day, and one request with a long CV costs up to about 100.
  cloudflare: { max: 100, seconds: TWO_DAYS },
};

// Where each provider's day begins: Google resets at midnight in California, Cloudflare at UTC.
const RESET_ZONES: Record<ProviderName, string> = {
  gemini: "America/Los_Angeles",
  cloudflare: "UTC",
};

// Takes one of the provider's requests of today. False: none is left.
export async function takeDailyQuota(
  limiter: RateLimiter,
  provider: ProviderName,
): Promise<boolean> {
  // "en-CA" writes a date as 2026-12-26.
  const format = new Intl.DateTimeFormat("en-CA", { timeZone: RESET_ZONES[provider] });
  const { allowed } = await limiter.hit(provider, format.format(new Date()));
  return allowed;
}

function keyOf(bucket: Bucket, who: string): string {
  return `limit:${bucket}:${who}`;
}

function toResult(bucket: Bucket, count: number, secondsLeft: number): HitResult {
  const allowed = count <= LIMITS[bucket].max;
  return { allowed, retryAfterSeconds: allowed ? 0 : secondsLeft };
}

// Counts in this process only. Used for tests and local development.
export class MemoryRateLimiter implements RateLimiter {
  private readonly counters = new Map<string, { count: number; expiresAt: number }>();

  async hit(bucket: Bucket, who: string): Promise<HitResult> {
    const key = keyOf(bucket, who);
    const now = Date.now();

    let counter = this.counters.get(key);
    if (!counter || now >= counter.expiresAt) {
      counter = { count: 0, expiresAt: now + LIMITS[bucket].seconds * 1_000 };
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

  async hit(bucket: Bucket, who: string): Promise<HitResult> {
    const key = keyOf(bucket, who);
    try {
      // One transaction, so a counter can never be left without an expiry.
      // NX sets the expiry only once, so trying again does not extend the wait.
      const [count, , secondsLeft] = await this.redis
        .multi()
        .incr(key)
        .expire(key, LIMITS[bucket].seconds, "NX")
        .ttl(key)
        .exec();
      return toResult(bucket, Number(count), Number(secondsLeft));
    } catch {
      // Drop the original error: Upstash puts the whole command, with the IP, in its message.
      throw new AppError("STORAGE_UNAVAILABLE");
    }
  }
}
