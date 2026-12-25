export type Config = {
  port: number;
  production: boolean;
  redis: { url: string; token: string } | null; // null: keep data in memory
};

// Reads the settings once at startup, so a missing variable stops the app immediately.
export function loadConfig(env: NodeJS.ProcessEnv): Config {
  const production = env.NODE_ENV === "production" || env.VERCEL !== undefined;
  const port = Number(env.PORT ?? 3001);

  const url = env.UPSTASH_REDIS_REST_URL?.trim();
  const token = env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (url && token) return { port, production, redis: { url, token } };

  // On a developer's machine Redis is optional, but half a setup is always a mistake.
  if (!production && !url && !token) return { port, production, redis: null };

  const missing = [
    ...(url ? [] : ["UPSTASH_REDIS_REST_URL"]),
    ...(token ? [] : ["UPSTASH_REDIS_REST_TOKEN"]),
  ];
  throw new Error(`Missing environment variables: ${missing.join(", ")}`);
}
