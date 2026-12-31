// The database: Supabase Postgres, or PGlite in tests. Values are never part of the SQL text.
// JSON is passed as text ($1::text::jsonb), so that both drivers send it the same way.
import postgres from "postgres";
import { AppError } from "./errors.js";

export type Db = {
  query<Row = Record<string, unknown>>(text: string, params?: unknown[]): Promise<Row[]>;
};

// The text to store in a jsonb column. Postgres refuses the null character and half of a
// character pair, which appears when a long CV is cut in the middle of an emoji.
export function toJson(value: unknown): string {
  return JSON.stringify(value, (_key, item: unknown) =>
    typeof item === "string"
      ? item.replaceAll("\u0000", "").replace(/\p{Surrogate}/gu, "\ufffd")
      : item,
  );
}

type Run = (text: string, params: unknown[]) => Promise<unknown[]>;

// Fail fast, so a user never waits long for a broken database.
const TIMEOUT_MS = 3_000;

export function createDb(run: Run): Db {
  return {
    async query<Row>(text: string, params: unknown[] = []): Promise<Row[]> {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const late = new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error("timeout")), TIMEOUT_MS);
      });
      try {
        return (await Promise.race([run(text, params), late])) as Row[];
      } catch {
        // Drop the original error: a database can quote a value in it, with the CV or an IP address.
        throw new AppError("STORAGE_UNAVAILABLE");
      } finally {
        clearTimeout(timer);
      }
    },
  };
}

// Supabase accepts a connection without TLS, and then the CVs would cross the internet as they
// are. So TLS is required for every database that is not on this machine, whatever the URL says.
// The transaction pooler has no prepared statements, and each instance needs only a few connections.
// The driver must also not send a query before the previous one has answered (pipelining): behind
// the pooler such a query can stay unanswered for good, and its connection is then stuck.
export function connectionOptions(url: string) {
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(new URL(url).hostname);
  return {
    ssl: local ? false : ("require" as const),
    prepare: false,
    max: 3,
    max_pipeline: 1,
    idle_timeout: 20,
    connect_timeout: 3,
  };
}

// `url` is the "Transaction pooler" connection string of Supabase.
export function connectDb(url: string): Db {
  const sql = postgres(url, connectionOptions(url));
  return createDb(async (text, params) => [...(await sql.unsafe(text, params as never[]))]);
}
