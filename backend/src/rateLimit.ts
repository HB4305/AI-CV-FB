import { AppError } from "./errors.js";

export type Bucket = "upload" | "ai" | "cv" | "feedback";
type HitResult = { allowed: boolean; retryAfterSeconds: number };

export interface RateLimiter {
  // Counts one request and says whether it is allowed. `who` is an IP address, or for the
  // "cv" bucket the id of a session.
  hit(bucket: Bucket, who: string): Promise<HitResult>;
}

const HOUR = 3_600;

// A school or an office can put many people behind one IP address, so the limits for an address
// are wide. The limit for one CV stops one person from using up what the whole network has.
const LIMITS: Record<Bucket, { max: number; seconds: number }> = {
  upload: { max: 60, seconds: HOUR }, // for each IP address
  ai: { max: 200, seconds: HOUR }, // for each IP address
  cv: { max: 30, seconds: HOUR }, // AI calls for each uploaded CV
  feedback: { max: 300, seconds: HOUR }, // for each IP address
};

function keyOf(bucket: Bucket, who: string): string {
  return `limit:${bucket}:${who}`;
}

function toResult(bucket: Bucket, count: number, secondsLeft: number): HitResult {
  const allowed = count <= LIMITS[bucket].max;
  return { allowed, retryAfterSeconds: allowed ? 0 : secondsLeft };
}

// Counts one AI call for one uploaded CV. The CV is asked first, so that a refused call does not
// count against everybody else on the same network.
export async function limitAiCall(
  limiter: RateLimiter,
  sessionId: string,
  ip: string,
): Promise<void> {
  const limits = [
    ["cv", sessionId],
    ["ai", ip],
  ] as const;
  for (const [bucket, who] of limits) {
    const { allowed, retryAfterSeconds } = await limiter.hit(bucket, who);
    if (!allowed) throw new AppError("TOO_MANY_REQUESTS", { retryAfterSeconds });
  }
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
