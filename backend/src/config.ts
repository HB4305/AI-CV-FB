export type Config = {
  cloudflare: { accountId: string; apiKey: string } | null; // null: no key, there is no AI
  port: number;
  production: boolean;
  redis: { url: string; token: string } | null; // null: keep data in memory
};

// Reads the settings once at startup, so a missing variable stops the app immediately.
export function loadConfig(env: NodeJS.ProcessEnv): Config {
  const production = env.NODE_ENV === "production" || env.VERCEL !== undefined;
  const port = Number(env.PORT ?? 3001);
  // Not required: without them only the AI features fail, and the rest of the app keeps working.
  const accountId = env.CLOUDFLARE_ACCOUNT_ID?.trim();
  const apiKey = env.CLOUDFLARE_API_TOKEN?.trim();
  const cloudflare = accountId && apiKey ? { accountId, apiKey } : null;
  const settings = { port, production, cloudflare };

  const url = env.UPSTASH_REDIS_REST_URL?.trim();
  const token = env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (url && token) return { ...settings, redis: { url, token } };

  // On a developer's machine Redis is optional, but half a setup is always a mistake.
  if (!production && !url && !token) return { ...settings, redis: null };

  const missing = [
    ...(url ? [] : ["UPSTASH_REDIS_REST_URL"]),
    ...(token ? [] : ["UPSTASH_REDIS_REST_TOKEN"]),
  ];
  throw new Error(`Missing environment variables: ${missing.join(", ")}`);
}
