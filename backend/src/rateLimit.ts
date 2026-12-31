import { createHash } from "node:crypto";
import type { Db } from "./db.js";
import { AppError } from "./errors.js";

export type Bucket = "upload" | "ai" | "cv" | "feedback" | "login";
type HitResult = { allowed: boolean; retryAfterSeconds: number };

export interface RateLimiter {
  // Counts one request and says whether it is allowed. `who` is an IP address, or for the
  // "cv" bucket the id of a session.
  hit(bucket: Bucket, who: string): Promise<HitResult>;
}

const HOUR = 3_600;
const DAY = 86_400;

// A school or an office can put many people behind one IP address, so the limits for an address
// are wide. The limit for one CV stops one person from using up what the whole network has. AI calls
// are counted over a day, because the free AI quota is for a day and everybody shares it: one
// address must not be able to use it all up.
const LIMITS: Record<Bucket, { max: number; seconds: number }> = {
  upload: { max: 60, seconds: HOUR }, // for each IP address
  ai: { max: 80, seconds: DAY }, // for each IP address, about a quarter of a day's quota
  cv: { max: 30, seconds: HOUR }, // AI calls for each uploaded CV
  feedback: { max: 300, seconds: HOUR }, // for each IP address
  login: { max: 10, seconds: HOUR }, // admin passwords tried from each IP address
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
    ["cv", sessionId, "TOO_MANY_REQUESTS"],
    ["ai", ip, "DAILY_IP_LIMIT"],
  ] as const;
  for (const [bucket, who, code] of limits) {
    const { allowed, retryAfterSeconds } = await limiter.hit(bucket, who);
    if (!allowed) throw new AppError(code, { retryAfterSeconds });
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

export class PostgresRateLimiter implements RateLimiter {
  private readonly db: Db;

  constructor(db: Db) {
    this.db = db;
  }

  async hit(bucket: Bucket, who: string): Promise<HitResult> {
    // `who` can be a session id, which must not be readable in the table.
    const key = keyOf(bucket, createHash("sha256").update(who).digest("hex"));
    const now = Date.now();
    // One statement, so two requests at the same moment are both counted. A counter whose time
    // is over starts again; otherwise its expiry stays, so trying again does not extend the wait.
    const rows = await this.db.query<{ count: number; expires_at: Date }>(
      `insert into app.rate_limits as r (key, count, expires_at) values ($1, 1, $2::timestamptz)
       on conflict (key) do update set
         count = case when r.expires_at <= $3::timestamptz then 1 else r.count + 1 end,
         expires_at = case when r.expires_at <= $3::timestamptz then excluded.expires_at else r.expires_at end
       returning count, expires_at`,
      [key, new Date(now + LIMITS[bucket].seconds * 1_000).toISOString(), new Date(now).toISOString()],
    );
    const { count, expires_at } = rows[0]!;
    return toResult(bucket, count, Math.ceil((expires_at.getTime() - now) / 1_000));
  }
}
